#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): what a Soul's copy weighs decoded, and what it would weigh if equal
// parts (the same bytes, so the same value) were one object.   node --expose-gc share-read.mjs <copy.records>
import { readFileSync } from 'node:fs';
import { decode } from '../../../src/brief/copy.mjs';

const file = readFileSync(process.argv[2]), SCOPES = new Map(), raws = new Map();
for (let at = 0; at + 38 <= file.length;) { const n = file.readUInt32BE(at + 34); if (n) raws.set(file.toString('latin1', at, at + 34), Uint8Array.from(file.subarray(at + 38, at + 38 + n))); at += 38 + n; }
/** `decode`, but a list (and with `maps` a map) whose bytes were met before is the one met before. */
function shared(bytes, seen, { maps, least = 0 }) {
  let at = 0;
  const arg = (i) => { if (i < 24) return i; const n = 1 << (i - 24); let v = 0n; for (let k = 0; k < n; k++) v = (v << 8n) | BigInt(bytes[at++]); return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v; };
  const item = () => {
    const from = at, b = bytes[at++], major = b >> 5, info = b & 31;
    if (major === 7) return info === 20 ? false : info === 21 ? true : null;
    const n = arg(info);
    if (major === 0) return n;
    if (major === 1) return typeof n === 'bigint' ? -1n - n : -1 - n;
    if (major === 3) { const s = Buffer.from(bytes.buffer, bytes.byteOffset + at, n).toString('utf8'); at += n; return s; }
    if (major === 2) { const v = bytes.slice(at, at + n); at += n; if (n !== 16) return v; const k = Buffer.from(v).toString('latin1'); return SCOPES.get(k) ?? (SCOPES.set(k, v), v); }
    let v;
    if (major === 4) v = Array.from({ length: n }, item); else { v = new Map(); for (let k = 0; k < n; k++) { const key = item(); v.set(key, item()); } }
    if ((major === 5 && !maps) || at - from < least) return v;
    const key = Buffer.from(bytes.buffer, bytes.byteOffset + from, at - from).toString('latin1'), one = seen.get(key);
    if (one !== undefined) return one;
    seen.set(key, v);
    return v;
  };
  return item();
}
const used = () => { gc(); gc(); return process.memoryUsage().heapUsed / 1048576; };
for (const [what, read, drop] of [['as today', (raw) => decode(raw, { kept: true })], ...[['lists shared', { maps: false }], ['lists and maps shared', { maps: true }], ['lists and maps of 12 bytes or more shared', { maps: true, least: 12 }]].map(([w, o]) => { let seen = new Map(); return [w, (raw) => shared(raw, seen, o), () => { const n = seen.size; seen = null; return n; }]; })]) {
  const before = used(), t0 = performance.now(), kept = [];
  for (const raw of raws.values()) kept.push(read(raw));
  const ms = Math.round(performance.now() - t0), withTable = used() - before;
  const parts = drop?.() ?? null;
  console.log(`${what}: ${kept.length} records, ${(used() - before).toFixed(1)} MB, ${withTable.toFixed(1)} with its table of ${parts} parts, ${ms} ms to decode`);
  globalThis.keep = kept;
}
console.log(`raw bytes: ${(([...raws.values()].reduce((a, r) => a + r.length, 0)) / 1048576).toFixed(1)} MB`);
// What one record is made of, by its keys: bytes, and how many different ones there are.
const by = new Map();
for (const raw of raws.values()) for (const [k, v] of decode(raw)) { const s = JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x instanceof Map ? [...x] : x instanceof Uint8Array ? Buffer.from(x).toString('hex') : x)); const r = by.get(k) ?? { n: 0, chars: 0, seen: new Set() }; r.n++; r.chars += s.length; r.seen.add(s); by.set(k, r); }
for (const [k, r] of by) console.log(`key ${k}: in ${r.n} records, ${r.chars} characters as text, ${r.seen.size} different`);
