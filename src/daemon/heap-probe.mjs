// Measuring only (soulsimulation/soulsimulation#10194), never merged: what a Soul's client holds over hours. Each minute a line in
// `heap.jsonl` beside its log. The Souls of a home take slots 0 to 9 as they start: an even slot is only written down; an
// odd one is collected whole every 15 minutes and says what it keeps, and slots 1 and 3 write their heap to files too.
import { appendFileSync, writeFileSync } from 'node:fs';
import { getHeapSpaceStatistics, writeHeapSnapshot } from 'node:v8';
import { collector } from './heap.mjs';

const MIN = 60_000, t0 = Date.now(), run = collector();
let slot = -1, k = 0;
for (let i = 0; i < 40 && slot < 0; i++) try { writeFileSync(`../../../slot-${i}`, String(process.pid), { flag: 'wx' }); slot = i; } catch { /* taken */ }
const SNAPS = new Set(process.env.HEAP_SNAPS ? process.env.HEAP_SNAPS.split(',').map(Number) : [10, 60, 120, 180, 240, 285]);
const mb = (b) => Math.round(b / 104857.6) / 10;
const line = (more = {}) => {
  const m = process.memoryUsage(), s = Object.fromEntries(getHeapSpaceStatistics().filter((x) => x.space_size).map((x) => [x.space_name.replace('_space', ''), [mb(x.space_used_size), mb(x.space_size)]]));
  appendFileSync('heap.jsonl', `${JSON.stringify({ at: Date.now(), min: Math.round((Date.now() - t0) / MIN), slot, rss: mb(m.rss), used: mb(m.heapUsed), total: mb(m.heapTotal), ext: mb(m.external), buf: mb(m.arrayBuffers), spaces: s, ...more })}\n`);
};
setInterval(async () => {
  k++;
  try {
    line();
    if (slot % 2 === 1 && (k === 10 || k % 15 === 0)) {
      const c = await run, a = performance.now();
      await c(); await c();
      line({ kept: true, ms: Math.round(performance.now() - a) });
    }
    if ((slot === 1 || slot === 3) && SNAPS.has(k)) { writeHeapSnapshot(`heap-${k}.heapsnapshot`); line({ snap: k }); }
  } catch (e) { appendFileSync('heap.jsonl', `${JSON.stringify({ at: Date.now(), error: String(e?.message ?? e) })}\n`); }
}, MIN).unref();
