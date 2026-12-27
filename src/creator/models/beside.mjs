// The files that belong to a model and lie beside it: its data, its pictures, its list of colours. The model names them, and a
// model may come from a stranger, so a name is never simply followed: only a file of the wanted kind, not hidden, in the
// model's own folder or below it, also after every link is followed. No address, no other folder; but a picture that is not where
// the model says is looked for by its name where a download has it (`picturesNear`). What was read is told.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { READS } from './limits.mjs';
import { nameOf, problem, tooMuch } from './problem.mjs';

export const DATA = /\.(bin|glbin|buffer)$/i, COLOURS = /\.mtl$/i, PICTURE = /\.(png|jpe?g|webp|avif|gif|bmp|tga|tiff?|ktx2?|dds|psd)$/i;
const hidden = (path) => path.split(/[\\/]/).some((p) => p.startsWith('.') && p !== '.');
/** The last part of a name, whatever computer it was written on. */
export const lastOf = (name) => String(name).split(/[\\/]/).pop();

/** Folders for a model's pictures inside its own; the ones that may stand beside it; and the folders of a model that have them there, as in `source/` and `textures/` of a download. Never `pictures/` or `images/` beside it: those may be the owner's own. */
const WITHIN = /^(textures?|tex|maps?|images?|pictures?|materials?)$/i,
  ASIDE = /^(textures?|tex|maps?)$/i,
  PACKED = /^(source|src|fbx|obj|blend|blender|gltf|models?|mesh|meshes|scenes?)$/i;
const NEAR = 10_000;
const stem = (name) => name.toLowerCase().replace(/\.[^.]*$/, '');
/** The first kinds to take when a picture is there in another kind than the model names. */
const KINDS = ['png', 'jpg', 'jpeg'], rank = (name) => (KINDS.indexOf(name.toLowerCase().split('.').pop()) + KINDS.length + 1) % (KINDS.length + 1);
/**
 * The pictures where a model in `folder` may have them: `{ names, stems }`, whole paths by file name and by file name without its
 * ending, in small letters. Plain files and folders only: no link, nothing hidden.
 */
export function picturesNear(folder) {
  const list = (at) => {
    try {
      return readdirSync(at, { withFileTypes: true }).filter((d) => !d.name.startsWith('.')).sort((a, b) => (a.name < b.name ? -1 : 1));
    } catch {
      return [];
    }
  };
  const folders = (at, named) => list(at).filter((d) => d.isDirectory() && named.test(d.name)).map((d) => join(at, d.name)),
    at = [folder, ...folders(folder, WITHIN), ...(PACKED.test(basename(folder)) ? folders(dirname(folder), ASIDE) : [])],
    files = at.flatMap((f) => list(f).filter((d) => d.isFile() && PICTURE.test(d.name)).map((d) => join(f, d.name))).slice(0, NEAR),
    by = (l, key) => Object.fromEntries(l.map((f) => [key(basename(f)), f]).reverse()); // the first one stays
  return { names: by(files, (n) => n.toLowerCase()), stems: by([...files].sort((a, b) => rank(a) - rank(b)), stem) };
}

export class Beside {
  constructor(path) {
    this.folder = realpathSync(dirname(resolve(path)));
    this.left = READS.file;
    this.kept = new Map();
  }
  /** What was read, by the names in the folder. */
  get names() {
    return [...this.kept.keys()].map((f) => nameOf(relative(this.folder, f).split(sep).join('/'), 'a file'));
  }
  get bytes() {
    return [...this.kept.values()].reduce((n, b) => n + b.length, 0);
  }
  /** The bytes of the file `name`, of a kind in `kinds`; null when there is none. A name that leads elsewhere is refused. */
  read(name, kinds, what = 'the model') {
    const no = () => problem('file.outside', `${what} names something that is no file of its own`, { where: nameOf(lastOf(name), '') });
    if (typeof name !== 'string' || !name || name.length > 1000 || name.includes('\0')) throw no();
    const plain = name.replaceAll('\\', '/');
    if (/^[a-z][a-z0-9+.-]*:/i.test(plain) || plain.startsWith('/') || hidden(plain) || !kinds.test(plain)) throw no();
    const at = this.found(resolve(this.folder, plain));
    if (!at) return null;
    const own = relative(this.folder, at);
    if (!at.startsWith(this.folder.endsWith(sep) ? this.folder : this.folder + sep) || hidden(own) || !kinds.test(own)) throw no();
    return this.take(at);
  }
  /**
   * The picture `name` where such a download has it, or null: `{ bytes, as }`, `as` when it is there in another kind only
   * (`wall.png` for `wall.psd`).
   */
  picture(name) {
    this.near ??= picturesNear(this.folder);
    const own = lastOf(name), at = PICTURE.test(own) ? Object.hasOwn(this.near.names, own.toLowerCase()) && this.near.names[own.toLowerCase()] : null;
    if (at) return { bytes: this.take(at), as: null };
    const other = PICTURE.test(own) && Object.hasOwn(this.near.stems, stem(own)) ? this.near.stems[stem(own)] : null;
    return other ? { bytes: this.take(other), as: basename(other) } : null;
  }
  take(at) {
    const no = () => problem('file.outside', 'what lies there is no file', { where: '' });
    const had = this.kept.get(at);
    if (had) return had;
    const facts = statSync(at);
    if (!facts.isFile()) throw no();
    if (facts.size > this.left) throw tooMuch('the files beside it, in bytes', facts.size, READS.file);
    this.left -= facts.size;
    const bytes = readFileSync(at);
    this.kept.set(at, bytes);
    return bytes;
  }
  /** Where a name truly leads; one written in other capitals too, as files from Windows often are. */
  found(at) {
    try {
      return realpathSync(at);
    } catch {
      try {
        const same = readdirSync(dirname(at)).find((n) => n.toLowerCase() === basename(at).toLowerCase());
        return same ? realpathSync(join(dirname(at), same)) : null;
      } catch {
        return null;
      }
    }
  }
}
