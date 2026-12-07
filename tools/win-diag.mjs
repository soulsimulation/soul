// TEMPORARY (souls#6645): each no-world test file on its own, with a per-file limit, to name what fails and what hangs.
import { spawn, execFileSync } from 'node:child_process';
const files = execFileSync(process.execPath, ['tools/test.mjs', '--no-world', '--list'], { encoding: 'utf8' })
  .split('\n').filter((l) => l.startsWith('run ')).map((l) => l.slice(6));
const LIMIT = 120_000, results = [];
async function one(f) {
  const t0 = Date.now(); let out = '';
  const c = spawn(process.execPath, ['tools/test.mjs', f], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TEST_CONCURRENCY: '1' } });
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  let hung = false;
  const timer = setTimeout(() => { hung = true; try { execFileSync('taskkill.exe', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { c.kill('SIGKILL'); } }, LIMIT);
  const code = await new Promise((r) => c.on('close', (code) => r(code)));
  clearTimeout(timer);
  const verdict = hung ? 'HANG' : code === 0 ? 'PASS' : 'FAIL';
  console.log(`${verdict} ${f} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (verdict !== 'PASS') results.push({ f, verdict, out });
}
const queue = [...files];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
for (const r of results) {
  console.log(`\n===== ${r.verdict} ${r.f}`);
  const lines = r.out.split('\n'), keep = [];
  lines.forEach((l, i) => { if (/✖|not ok|Error|error|expected|actual|at .*test\.mjs/.test(l)) keep.push(i); });
  const shown = new Set(keep.flatMap((i) => [i - 1, i, i + 1, i + 2]));
  console.log(lines.filter((_, i) => shown.has(i)).slice(0, 80).join('\n'));
  if (r.verdict === 'HANG') console.log(lines.slice(-30).join('\n'));
}
console.log(`\n${results.length} of ${files.length} files not passing`);
process.exitCode = results.length ? 1 : 0;
