import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rowsOf } from '../src/brief/copy.mjs';
import { loadInto, readSaved } from '../src/daemon/saved-copy.mjs';
const [pkg, dir] = process.argv.slice(2).map((d) => resolve(d));
const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
const head = JSON.parse(readFileSync(join(dir, 'copy.json'), 'utf8'));
const copy = new wire.Copy();
loadInto(copy, readSaved({ copy: join(dir, 'copy.records'), copyHead: join(dir, 'copy.json') }, { world: head.world }));
const used = () => { gc(); gc(); const u = process.memoryUsage(); return u.heapUsed + u.arrayBuffers; };
const rows = rowsOf(copy);
const by = new Map(), shapes = new Map();
for (const r of rows.values()) { const ks = Object.getOwnPropertyNames(r); for (const k of ks) by.set(k, (by.get(k) ?? 0) + 1); }
console.log([...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
// a copy of each property alone, as if the rows held only it: structured values cloned, strings re-made
for (const k of by.keys()) { const a = used(); const out = []; for (const r of rows.values()) if (r[k] !== undefined) out.push(typeof r[k] === 'string' ? Buffer.from(r[k]).toString() : typeof r[k] === 'object' ? structuredClone(r[k]) : r[k]); const mb = (used() - a) / 1048576; if (mb > 0.3) console.log(k.padEnd(20), mb.toFixed(1), 'MB', out.length); }
{ const a = used(); const out = [...rows.values()].map((r) => { const o = {}; for (const k of Object.getOwnPropertyNames(r)) Object.defineProperty(o, k, Object.getOwnPropertyDescriptor(r, k)); return o; }); console.log('the row objects alone', ((used() - a) / 1048576).toFixed(1), 'MB', out.length); }
{ const a = used(); const out = [...rows.values()].map((r) => { const o = {}; for (const k of Object.getOwnPropertyNames(r)) o[k] = r[k]; return o; }); console.log('the same, all enumerable', ((used() - a) / 1048576).toFixed(1), 'MB', out.length); }
