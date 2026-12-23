import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HEAP = new URL('./heap.mjs', import.meta.url).href, DAEMON = fileURLToPath(new URL('./daemon.mjs', import.meta.url));
const node = (...args) => spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 120_000, env: { PATH: process.env.PATH ?? '' } });

// a process that keeps the same things and makes garbage that lives a while, so only a whole collection takes it: the most its heap reached, over what it keeps
const reached = (limited) => {
  const r = node('--expose-gc', '--input-type=module', '-e', `
    import { limitHeapGrowth } from ${JSON.stringify(HEAP)};
    if (${limited}) limitHeapGrowth();
    const some = (n) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, at: [i, i + 1, i + 2], pose: { p: i * 1.5 } }));
    const used = () => process.memoryUsage().heapUsed, kept = some(200_000), lately = [];
    gc(); gc(); const held = used(); let most = 0;
    for (let k = 0; k < 8000; k++) { lately[k % 100] = some(1_000); most = Math.max(most, used()); await new Promise((ok) => setImmediate(ok)); }
    console.log(kept.length && most / held);`);
  assert.equal(r.status, 0, r.stderr);
  return Number(r.stdout);
};

test('garbage lifts the heap about half as far as without it', () => {
  const limited = reached(true), free = reached(false);
  assert.ok(limited < free * 0.65, `${limited.toFixed(2)} times what it holds with it, ${free.toFixed(2)} without`);
});

test('the daemon sets it before anything else', () => {
  const told = `data:text/javascript,${encodeURIComponent(`import v8 from 'node:v8'; import { syncBuiltinESMExports } from 'node:module';
    v8.setFlagsFromString = (flag) => process.stdout.write(flag); syncBuiltinESMExports();`)}`;
  const r = node('--import', told, DAEMON);
  assert.match(r.stderr, /^usage: daemon\.mjs/);
  assert.equal(r.stdout, '--heap-growing-percent=30');
});
