import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { decode } from '../src/brief/copy.mjs';
import { readSaved } from '../src/daemon/saved-copy.mjs';
const dir = resolve(process.argv[2]);
const head = JSON.parse(readFileSync(join(dir, 'copy.json'), 'utf8'));
const { index } = readSaved({ copy: join(dir, 'copy.records'), copyHead: join(dir, 'copy.json') }, { world: head.world });
const used = () => { gc(); gc(); const u = process.memoryUsage(); return u.heapUsed + u.arrayBuffers; };
const kept = (name, f) => { const a = used(); const out = []; for (const b of index.values()) if (b.length) { const v = f(b); if (v !== undefined) out.push(v); } console.log(name.padEnd(34), ((used() - a) / 1048576).toFixed(1), 'MB in', out.length); return out.length; };
kept('all', (b) => decode(b));
const plain = (v) => v instanceof Uint8Array ? Buffer.from(v).toString('hex') : Array.isArray(v) ? v.map(plain) : v instanceof Map ? [...v].map(([k, x]) => [k, plain(x)]) : typeof v === 'bigint' ? String(v) : v;
kept('own as text', (b) => { const m = decode(b); m.delete(10); return JSON.stringify(plain(m)); });
for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) kept(`key ${k}`, (b) => decode(b).get(k));
const by = new Map(), seen = new Map(); let total = 0;
const walk = (v) => { if (v instanceof Uint8Array) { total++; by.set(v.length, (by.get(v.length) ?? 0) + 1); const h = Buffer.from(v).toString('latin1'); if (!seen.has(v.length)) seen.set(v.length, new Set()); seen.get(v.length).add(h); } else if (Array.isArray(v)) v.forEach(walk); else if (v instanceof Map) for (const [a, b] of v) { walk(a); walk(b); } };
for (const b of index.values()) if (b.length) walk(decode(b));
console.log('byte strings', total, [...by].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([l, n]) => `${l}B x${n} (${seen.get(l).size} distinct)`).join(', '));
const f6 = new Map(); for (const b of index.values()) if (b.length) { const f = decode(b).get(6); if (f instanceof Map) for (const [n, v] of f) f6.set(n, (f6.get(n) ?? 0) + JSON.stringify(plain(v)).length); }
console.log('fields by text size', [...f6].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, s]) => `${n}: ${(s / 1048576).toFixed(1)}`).join(', '));
