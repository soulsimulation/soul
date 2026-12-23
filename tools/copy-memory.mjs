// What a Soul's copy of its world costs in memory: a saved copy (a stopped Soul's runtime folder, copy.json and
// copy.records) loaded as the daemon loads it, its rows read, its records indexed for the stream's entries and each
// thing's state read; the JS heap after a collection, by step.
//   node --expose-gc tools/copy-memory.mjs --pkg <replica's WASM package> --runtime <a runtime folder>
// Reads only the two copy files. (soulsimulation/soulsimulation#8107)
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (n) => { const k = process.argv.indexOf(`--${n}`); if (k < 0) throw new Error(`--${n} is needed`); return resolve(process.argv[k + 1]); };
const pkg = arg('pkg'), dir = arg('runtime'), src = join(import.meta.dirname, '../src');
const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
const wasm = wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
const { loadInto, readSaved } = await import(`${src}/daemon/saved-copy.mjs`);
const { rowsOf } = await import(`${src}/brief/copy.mjs`);
const { pathTo } = await import(`${src}/sync/apply.mjs`);

const mb = (b) => Math.round(b / 104857.6) / 10;
let last = 0;
const step = (name, f) => {
  const t = performance.now(), v = f(), ms = Math.round(performance.now() - t);
  const peak = mb(process.memoryUsage().heapUsed);
  gc(); gc();
  const u = process.memoryUsage(), own = u.heapUsed + u.arrayBuffers;
  console.log(`${name.padEnd(28)} ${String(ms).padStart(6)} ms  before a collection ${String(peak).padStart(6)} MB  kept ${String(mb(own)).padStart(6)} MB  (${mb(own - last) >= 0 ? '+' : ''}${mb(own - last)})  resident ${mb(u.rss)}  wasm ${mb(wasm.memory.buffer.byteLength)}`);
  last = own;
  return v;
};
step('modules', () => {});
const copy = new wire.Copy();
step('the copy loaded', () => {
  const head = JSON.parse(readFileSync(join(dir, 'copy.json'), 'utf8'));
  const saved = readSaved({ copy: join(dir, 'copy.records'), copyHead: join(dir, 'copy.json') }, { world: head.world });
  if (saved.why) throw new Error(`not loaded: ${saved.why}`);
  loadInto(copy, saved);
});
const rows = step('its rows', () => rowsOf(copy));
step('its index for entries', () => pathTo(copy, rows.keys().next().value));
console.log(`${rows.size} rows`);
