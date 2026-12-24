#!/usr/bin/env node
// What holds a heap's bytes (soulsimulation/soulsimulation#6444): a .heapsnapshot's dominator tree, the parts over a size.
//   node heap-read.mjs <file.heapsnapshot> [least MB, 0.5]
import { readFileSync } from 'node:fs';
const s = JSON.parse(readFileSync(process.argv[2], 'utf8')), LEAST = Number(process.argv[3] ?? 0.5) * 1048576;
const { nodes, edges, strings } = s, meta = s.snapshot.meta, NF = meta.node_fields.length, EF = meta.edge_fields.length;
const nt = meta.node_types[0], et = meta.edge_types[0], n = nodes.length / NF, [T, NAME, SELF, EC] = ['type', 'name', 'self_size', 'edge_count'].map((k) => meta.node_fields.indexOf(k));
const first = new Uint32Array(n + 1), predN = new Uint32Array(n + 1), weak = et.indexOf('weak');
for (let i = 0; i < n; i++) first[i + 1] = first[i] + nodes[i * NF + EC];
const to = (e) => edges[e * EF + 2] / NF, real = (e) => edges[e * EF] !== weak;
// Depth first from the root, in postorder.
const order = new Int32Array(n).fill(-1), post = [], at = first.slice(0, n), stack = [0], seen = new Uint8Array(n); seen[0] = 1;
while (stack.length) {
  const v = stack[stack.length - 1];
  if (at[v] < first[v + 1]) { const e = at[v]++; if (real(e) && !seen[to(e)]) { seen[to(e)] = 1; stack.push(to(e)); } } else { order[v] = post.length; post.push(v); stack.pop(); }
}
for (let v = 0; v < n; v++) if (seen[v]) for (let e = first[v]; e < first[v + 1]; e++) if (real(e)) predN[to(e) + 1]++;
for (let i = 0; i < n; i++) predN[i + 1] += predN[i];
const pred = new Uint32Array(predN[n]), fill = predN.slice();
for (let v = 0; v < n; v++) if (seen[v]) for (let e = first[v]; e < first[v + 1]; e++) if (real(e)) pred[fill[to(e)]++] = v;
const dom = new Int32Array(n).fill(-1); dom[0] = 0;
for (let changed = true; changed;) {
  changed = false;
  for (let k = post.length - 2; k >= 0; k--) {
    const v = post[k]; let d = -1;
    for (let p = predN[v]; p < predN[v + 1]; p++) {
      let u = pred[p]; if (dom[u] < 0) continue;
      if (d < 0) { d = u; continue; }
      while (u !== d) { while (order[u] < order[d]) u = dom[u]; while (order[d] < order[u]) d = dom[d]; }
    }
    if (d !== dom[v]) { dom[v] = d; changed = true; }
  }
}
const kept = new Float64Array(n), below = new Map(), byType = {}; let total = 0;
for (let v = 0; v < n; v++) { const b = nodes[v * NF + SELF]; kept[v] = b; total += b; const t = nt[nodes[v * NF + T]]; byType[t] = (byType[t] ?? 0) + b; }
for (const v of post) if (v) kept[dom[v]] += kept[v];
for (const v of post) if (v && kept[v] >= LEAST) below.set(dom[v], [...(below.get(dom[v]) ?? []), v]);
const mb = (b) => (b / 1048576).toFixed(1);
const edgeTo = (v) => { for (let p = predN[v]; p < predN[v + 1]; p++) if (pred[p] === dom[v]) for (let e = first[dom[v]]; e < first[dom[v] + 1]; e++) if (to(e) === v && real(e)) { const k = et[edges[e * EF]], x = edges[e * EF + 1]; return k === 'element' || k === 'hidden' ? `[${x}]` : strings[x]; } return '~'; };
console.log(`heap ${mb(total)} MB, ${n} nodes; by type: ${Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, b]) => `${k} ${mb(b)}`).join(', ')}`);
// What the objects themselves weigh, by their maker's name, and the arrays by what holds them.
const byName = new Map(), add = (k, b) => { const r = byName.get(k) ?? [0, 0]; r[0] += b; r[1]++; byName.set(k, r); };
for (let v = 0; v < n; v++) { const t = nt[nodes[v * NF + T]], own = nodes[v * NF + SELF]; if (t === 'object' || t === 'native') add(`${t} ${strings[nodes[v * NF + NAME]].slice(0, 40)}`, own); else if (t === 'array' && dom[v] > 0) { const u = dom[v]; add(`array of ${nt[nodes[u * NF + T]]} ${strings[nodes[u * NF + NAME]].slice(0, 30).replace(/\s+/g, ' ')}, ${edgeTo(v).slice(0, 20)}`, own); } }
console.log([...byName].sort((a, b) => b[1][0] - a[1][0]).slice(0, 25).map(([k, [b, c]]) => `  ${mb(b)} MB, ${c} of ${k}`).join('\n'));
const show = (v, depth) => {
  for (const c of (below.get(v) ?? []).sort((a, b) => kept[b] - kept[a]).slice(0, 14)) {
    console.log(`${'  '.repeat(depth)}${mb(kept[c])} ${edgeTo(c).slice(0, 60)} <${nt[nodes[c * NF + T]]} ${strings[nodes[c * NF + NAME]].slice(0, 60).replace(/\s+/g, ' ')}>`);
    if (depth < 14) show(c, depth + 1);
  }
};
show(0, 0);
