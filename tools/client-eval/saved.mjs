// A test Soul's copy as its background process saved it on a clean stop, read back through the client's own `rowsOf`: the rows
// `find` reads, with what is never printed (a row's import origin). The runners' own Souls only, in their own temp homes.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rowsOf } from '../../src/brief/copy.mjs';
import { loadInto, readSaved } from '../../src/daemon/saved-copy.mjs';

/** → `{disk: {records, head, total}, rows: Map id → row}`; `home` is the Soul's, `pkg` the replica's package. */
export async function savedCopy(home, soul, pkg) {
  const rt = join(home, 'souls', soul, 'runtime'), paths = { copy: join(rt, 'copy.records'), copyHead: join(rt, 'copy.json') };
  const disk = { records: statSync(paths.copy).size, head: statSync(paths.copyHead).size };
  disk.total = disk.records + disk.head;
  const saved = readSaved(paths, {});
  if (!saved.head) throw new Error(`the Soul's saved copy did not read back: ${saved.why}`);
  const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
  const copy = new wire.Copy();
  loadInto(copy, saved);
  return { disk, rows: new Map(rowsOf(copy)) };
}
