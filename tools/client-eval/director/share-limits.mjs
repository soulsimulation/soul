#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): what a Soul's copy weighs decoded when short equal parts are one
// object, by the longest part looked up and the most the table holds; the table counts, as it stays.
//   node --expose-gc share-limits.mjs <copy.records> [<most bytes> <table's most> <texts 0|1>]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { decode } from '../../../src/brief/copy.mjs';

const [path, mostSaid, cap, textsSaid] = process.argv.slice(2);
if (mostSaid === undefined) {
  for (const v of [[0, 0, 0], [12, 1e9, 0], [24, 1e9, 0], [32, 1e9, 0], [48, 1e9, 0], [96, 1e9, 0], [24, 1e9, 1], [48, 1e9, 1], [24, 8192, 1], [32, 8192, 1], [48, 8192, 1], [32, 16384, 1], [48, 16384, 1], [32, 4096, 1]])
    process.stdout.write(spawnSync(process.execPath, ['--expose-gc', import.meta.filename, path, ...v.map(String)], { encoding: 'utf8' }).stdout);
  process.exit();
}
const most = Number(mostSaid), table = Number(cap), texts = textsSaid === '1', file = readFileSync(path), SCOPES = new Map(), raws = new Map();
for (let at = 0; at + 38 <= file.length;) { const n = file.readUInt32BE(at + 34); if (n) raws.set(file.toString('latin1', at, at + 34), Uint8Array.from(file.subarray(at + 38, at + 38 + n))); at += 38 + n; }
let seen = new Map(), begun = 0;
const one = (bytes, from, to, v) => {
  const key = Buffer.from(bytes.buffer, bytes.byteOffset + from, to - from).toString('latin1'), was = seen.get(key);
  if (was !== undefined) return was;
  if (seen.size >= table) { seen = new Map(); begun++; }
  seen.set(key, v);
  return v;
};
function shared(bytes) {
  let at = 0;
  const arg = (i) => { if (i < 24) return i; const n = 1 << (i - 24); let v = 0n; for (let k = 0; k < n; k++) v = (v << 8n) | BigInt(bytes[at++]); return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v; };
  const item = () => {
    const from = at, b = bytes[at++], major = b >> 5, info = b & 31;
    if (major === 7) return info === 20 ? false : info === 21 ? true : null;
    const n = arg(info);
    if (major === 0) return n;
    if (major === 1) return typeof n === 'bigint' ? -1n - n : -1 - n;
    if (major === 3) { const s = Buffer.from(bytes.buffer, bytes.byteOffset + at, n).toString('utf8'); at += n; return texts && at - from <= most ? one(bytes, from, at, s) : s; }
    if (major === 2) { const v = bytes.slice(at, at + n); at += n; if (n !== 16) return v; const k = Buffer.from(v).toString('latin1'); return SCOPES.get(k) ?? (SCOPES.set(k, v), v); }
    let v;
    if (major === 4) v = Array.from({ length: n }, item); else { v = new Map(); for (let k = 0; k < n; k++) { const key = item(); v.set(key, item()); } }
    return at - from <= most ? one(bytes, from, at, v) : v;
  };
  return item();
}
const used = () => { gc(); gc(); return process.memoryUsage().heapUsed / 1048576; };
const before = used(), t0 = performance.now(), kept = [];
for (const raw of raws.values()) kept.push(most ? shared(raw) : decode(raw, { kept: true }));
const ms = Math.round(performance.now() - t0);
console.log(`limit ${most} bytes, table ${table}, texts ${texts ? 'too' : 'no'}: ${(used() - before).toFixed(1)} MB with its table of ${seen.size} parts, begun again ${begun} times, ${ms} ms for ${kept.length} records`);
