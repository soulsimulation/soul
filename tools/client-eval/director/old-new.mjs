#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): one saved copy read by two trees of the client, and read again after
// each of some hundred changes: every row (hidden fields too), every place and shape, in order, must be the same.
//   node old-new.mjs <old tree> <new tree> <runtime folder> [changes]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [oldTree, newTree, rt, n = '300'] = process.argv.slice(2);
const plain = (v) => {
  if (typeof v === 'bigint') return `${v}n`;
  if (v instanceof Uint8Array) return `x${Buffer.from(v).toString('hex')}`;
  if (v instanceof Map) return ['map', ...[...v].map(([k, x]) => [plain(k), plain(x)])];
  if (v instanceof Set) return ['set', ...[...v].map(plain)];
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.getOwnPropertyNames(v).map((k) => [k, plain(v[k])]));
  return v;
};
const digest = (v) => createHash('sha256').update(JSON.stringify(plain(v))).digest('hex');
async function side(tree) {
  const mod = (p) => import(pathToFileURL(resolve(tree, p)).href);
  const { rowsOf, posesOf, shapesOf } = await mod('src/brief/copy.mjs'), { loadInto, readSaved } = await mod('src/daemon/saved-copy.mjs'), { applyEntry } = await mod('src/sync/apply.mjs');
  const { DEFAULT_PKG } = await mod('src/daemon/client.mjs'), wire = await import(pathToFileURL(join(DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(DEFAULT_PKG, 'replica_bg.wasm')) });
  const saved = readSaved({ copy: join(rt, 'copy.records'), copyHead: join(rt, 'copy.json') }, {});
  if (!saved.head) throw new Error(`the copy did not read back: ${saved.why}`);
  const copy = new wire.Copy();
  loadInto(copy, saved);
  return { copy, hashes: Buffer.from(saved.head.hashes, 'hex'), read: () => ({ rows: digest(rowsOf(copy)), places: digest(posesOf(copy)), shapes: digest(shapesOf(copy)), n: rowsOf(copy).size }), rows: () => rowsOf(copy), apply(e) { const got = applyEntry(copy, e, this.hashes); if (got?.hashes) this.hashes = got.hashes; return got?.ok ? 'ok' : JSON.stringify(got); } };
}
const a = await side(oldTree), b = await side(newTree);
const same = (what) => { const x = a.read(), y = b.read(); if (JSON.stringify(x) !== JSON.stringify(y)) { console.log(`DIFFERENT ${what}: ${JSON.stringify(x)} ${JSON.stringify(y)}`); process.exit(1); } return x; };
console.log(`as saved: the same, ${JSON.stringify(same('as saved'))}`);
let seed = 7; const rand = (k) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % k; };
const ids = [...a.rows().keys()], done = {};
const raw = (id) => { const [s, c] = id.split('-'); return [Uint8Array.from(Buffer.from(s, 'hex')), Number(c)]; };
const seq0 = 2 ** 40;
for (let k = 0; k < Number(n); k++) {
  const id = ids[rand(ids.length)], what = new Map([[1, 4], [2, raw(id)], [3, 20], [4, rand(1e6)]]);
  const e = () => new Map([[1, seq0 + k], [6, raw(id)], [7, [new Map(what)]]]), x = a.apply(e()), y = b.apply(e());
  if (x !== y) { console.log(`DIFFERENT at change ${k}: ${x} ${y}`); process.exit(1); }
  done[x] = (done[x] ?? 0) + 1;
  if (x === 'ok') same(`after change ${k}`);
}
console.log(`changes: ${JSON.stringify(done)}; every row, place and shape the same after each`);
