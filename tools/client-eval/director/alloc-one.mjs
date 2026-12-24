#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): what one answer of a Soul's client allocates, and where.
//   node alloc-one.mjs <home> <soul id>   (its client started with alloc-load.mjs)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../../../src/daemon/client.mjs';
import { runtimeOf } from '../../../src/home/home.mjs';

const [home, id] = process.argv.slice(2), rt = runtimeOf(home, id), ask = (r) => request(rt.socket, r, 20_000), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const { pid, map } = await ask({ op: 'status', peek: true, map: true }), at = map?.me?.at ?? [0, 0], flag = join(rt.dir, 'alloc-on');
let n = 0;
const until = async (f) => { for (let k = 0; k < 600 && !f(); k++) await sleep(20); };
const where = (f) => `${f.functionName || '(unnamed)'} ${f.url.split('/src/').at(-1).replace(/^node:/, 'node:')}:${f.lineNumber + 1}`;
async function sampled(what, run) {
  process.kill(pid, 'SIGUSR2'); await until(() => existsSync(flag));
  const t0 = performance.now(), said = await run(), ms = Math.round(performance.now() - t0);
  process.kill(pid, 'SIGUSR2'); await until(() => !existsSync(flag));
  const { head, error } = JSON.parse(readFileSync(join(rt.dir, `alloc-${++n}.json`), 'utf8')), own = new Map(), all = new Map();
  if (error) { console.log(what, error); return; }
  const walk = (node, over) => {
    const w = where(node.callFrame), first = !over.has(w); let b = node.selfSize;
    if (first) over.add(w);
    for (const c of node.children) b += walk(c, over);
    if (first) { over.delete(w); all.set(w, (all.get(w) ?? 0) + b); }
    own.set(w, (own.get(w) ?? 0) + node.selfSize);
    return b;
  };
  const total = walk(head, new Set()), mb = (b) => (b / 1048576).toFixed(1), top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([w, b]) => `    ${mb(b)} MB ${w}`).join('\n');
  console.log(`== ${what}: ${ms} ms, ${mb(total)} MB allocated, answer ${JSON.stringify(said ?? null).length} characters${said?.code ? ` (${said.code})` : ''}\n  with what they call:\n${top(all, 34)}\n  themselves:\n${top(own, 14)}`);
}
const walkTo = (d) => ({ op: 'act', acts: [`walk:${Math.round((at[0] + d) * 10) / 10},${Math.round(at[1] * 10) / 10}`] });
await sampled('three seconds with nothing asked', () => sleep(3000));
await sampled('a look, nothing changed', () => ask({ op: 'look' }));
await sampled('a look again', () => ask({ op: 'look' }));
await sampled('an act, a walk of two metres', () => ask(walkTo(2)));
await sampled('a look while it walks', () => ask({ op: 'look' }));
await sleep(4000);
await sampled('an act, a walk back', () => ask(walkTo(-2)));
await sleep(4000);
await sampled('a look after it walked', () => ask({ op: 'look' }));
for (const k of [2, 3]) {
  await sleep(20_000);
  await ask(walkTo(2)); await sleep(4000); await ask(walkTo(-2)); await sleep(4000);
  await sampled(`a look after walk ${k}`, () => ask({ op: 'look' }));
}
