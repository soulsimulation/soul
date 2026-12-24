// How long an add waits: six processes with ten adds each in one go (the test as it is), and in rounds (one each, together).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const MANY = 6, EACH = 10, url = new URL('../../src/cli/rule.mjs', import.meta.url).href;
async function run(rounds) {
  const home = mkdtempSync(join(tmpdir(), 'rw-')), soulDir = join(home, 'souls/s_x'), stateFile = join(home, 'none.json');
  const code = `import { ruleLocal } from ${JSON.stringify(url)};
    const add = () => { const t = performance.now(); let e = null; try { ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, ${JSON.stringify({ home, soulDir, stateFile })}); } catch (x) { e = x.code + ' ' + (x.syscall ?? ''); } return [Math.round(performance.now() - t), e]; };
    process.stdin.on('data', () => { process.stdout.write(JSON.stringify(Array.from({ length: ${rounds ? 1 : EACH} }, add)) + '\\n'); });
    process.stderr.write('ready');`;
  const all = Array.from({ length: MANY }, () => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'pipe' }));
  await Promise.all(all.map((p) => new Promise((ok) => p.stderr.once('data', ok))));
  const waits = [], t0 = performance.now();
  for (let k = 0; k < (rounds ? EACH : 1); k++) {
    const said = all.map((p) => new Promise((ok) => { let o = ''; const f = (d) => { o += d; if (o.endsWith('\n')) { p.stdout.off('data', f); ok(JSON.parse(o)); } }; p.stdout.on('data', f); }));
    for (const p of all) p.stdin.write('go\n');
    waits.push(...(await Promise.all(said)).flat());
  }
  const took = Math.round(performance.now() - t0), ms = waits.map((w) => w[0]).sort((a, b) => a - b), closed = all.map((p) => new Promise((ok) => p.on('close', ok)));
  for (const p of all) p.stdin.end();
  await Promise.all(closed);
  rmSync(home, { recursive: true, force: true, maxRetries: 10 });
  return { took, middle: ms[30], most: ms.slice(-3), refused: waits.filter((w) => w[1]).map((w) => w[1]) };
}
for (let k = 0; k < Number(process.argv[2] ?? 5); k++) console.log(JSON.stringify({ go: await run(false), rounds: await run(true) }));
