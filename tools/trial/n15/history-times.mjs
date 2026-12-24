// node history-times.mjs <a world's folder> [from ISO] [to ISO]
// Counts, in the recorded past a world wrote, the minutes ("bundles") the strict reader refuses because a record is older than the one before
// it, or lies outside the bundle's window (#10251). Reads files only: no engine, no network, no browser. Exits 1 when there is one.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { join } from 'node:path';
const { decode } = await import('cborg');
const [root, a, b] = process.argv.slice(2), from = a ? Date.parse(a) * 1000 : -Infinity, to = b ? Date.parse(b) * 1000 : Infinity;
if (Number.isNaN(from) || Number.isNaN(to)) throw Error('a time that does not read');
const dir = ['world/world/history/bundles', 'world/history/bundles', 'history/bundles', 'bundles'].map((p) => join(root, p)).find(existsSync);
if (!dir) throw Error(`no history/bundles under ${root}`);
const iso = (us) => new Date(us / 1000).toISOString().slice(5, 23), files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f !== 'index') files.push(p); } };
walk(dir);
const seen = new Map(); let unread = 0;
for (const f of files) {
  let m; try { m = decode(inflateRawSync(readFileSync(f)), { useMaps: true }); } catch { unread++; continue; }
  if (!(m instanceof Map) || !(m.get(6) instanceof Map)) { unread++; continue; }
  const start = Number(m.get(3)), end = start + Number(m.get(4)); if (end <= from || start >= to) continue;
  let last = -Infinity, back = 0, out = 0, worst = 0, first = null; const rows = m.get(6).get(8) ?? [];
  for (const r of rows) { const t = Number(r.get(2)); if (t < last) { back++; worst = Math.max(worst, last - t); first ??= r.get(1); } else last = t; if (t < start || t >= end) { out++; first ??= r.get(1); } }
  const k = `${start} ${end}`; if (!seen.has(k) || seen.get(k).rows < rows.length) seen.set(k, { start, end, rows: rows.length, back, out, worst, first });
}
const all = [...seen.values()].sort((x, y) => x.start - y.start), bad = all.filter((x) => x.back || x.out);
for (const x of bad) console.log(`REFUSED ${iso(x.start)} to ${iso(x.end)}: ${x.back} records back in time (at most ${x.worst / 1000} ms), ${x.out} outside the window, of ${x.rows}; the first is record ${x.first}`);
console.log(`bundles ${all.length}, records ${all.reduce((n, x) => n + x.rows, 0)}, refused ${bad.length}${unread ? `, files not read as a bundle ${unread}` : ''}${all.length ? `; ${iso(all[0].start)} to ${iso(all.at(-1).end)}` : ''}`);
if (!all.length) process.exitCode = 2; else if (bad.length) process.exitCode = 1;
