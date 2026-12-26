// The files that belong to a model and lie beside it: its data, its pictures, its list of colours. The model names them, and a
// model may come from a stranger, so a name is never simply followed: only a file of the wanted kind, not hidden, in the
// model's own folder or below it, also after every link is followed. No address, no other folder. What was read is told.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { READS } from './limits.mjs';
import { nameOf, problem, tooMuch } from './problem.mjs';

export const DATA = /\.(bin|glbin|buffer)$/i, COLOURS = /\.mtl$/i, PICTURE = /\.(png|jpe?g|webp|avif|gif|bmp|tga|tiff?|ktx2?|dds|psd)$/i;
const hidden = (path) => path.split(/[\\/]/).some((p) => p.startsWith('.') && p !== '.');
/** The last part of a name, whatever computer it was written on. */
export const lastOf = (name) => String(name).split(/[\\/]/).pop();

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
