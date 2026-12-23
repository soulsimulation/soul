// Trial only: the rule test's six commands at once, many rounds; each refusal with its name, its words and how long it had waited.
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, cpus } from 'node:os'; import { join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
const [rounds, burners, reading = 0] = process.argv.slice(2).map(Number), rule = pathToFileURL(resolve('src/cli/rule.mjs')).href;
const burn = Array.from({ length: burners }, () => spawn(process.execPath, ['-e', 'const f=require("fs"),p=require("path").join(require("os").tmpdir(),"burn"+process.pid);for(;;){f.writeFileSync(p,"x".repeat(4096));f.readFileSync(p);f.rmSync(p)}'], { stdio: 'ignore' }));
const { ruleLocal } = await import(rule); const no = {}; let refused = 0, lost = 0, longest = 0; const took = [], waits = [];
for (let r = 0; r < rounds; r++) {
  const home = mkdtempSync(join(tmpdir(), 'rule-many-')), soulDir = join(home, 'souls/s_x'), stateFile = join(home, 'none.json');
  const code = `import { ruleLocal } from ${JSON.stringify(rule)}; process.stdin.once('data', () => { const ids = [], bad = [], ms = [];
    for (let k = 0; k < 10; k++) { const t = Date.now(); try { ids.push(ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, { home: ${JSON.stringify(home)}, soulDir: ${JSON.stringify(soulDir)}, stateFile: ${JSON.stringify(stateFile)} }).added.id); ms.push(Date.now() - t); } catch (e) { bad.push([e.code, e.syscall ?? '', Date.now() - t, String(e.message).replace(/[A-Z]:\\\\[^ ']*/g, '<file>').slice(0, 120)]); } }
    process.stdout.write(JSON.stringify({ ids, bad, ms })); process.stdin.pause(); }); process.stderr.write('ready');`;
  const all = Array.from({ length: 6 }, () => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'pipe' }));
  const outs = all.map((p) => new Promise((ok) => { let o = ''; p.stdout.on('data', (d) => { o += d; }); p.on('close', () => ok(JSON.parse(o))); }));
  await Promise.all(all.map((p) => once(p.stderr, 'data'))); const rd = Array.from({ length: reading }, () => spawn(process.execPath, ['--input-type=module', '-e', `import { readFileSync } from 'node:fs'; process.stderr.write('ready'); for (;;) try { readFileSync(${JSON.stringify(join(soulDir, 'memory/schedule.md'))}); } catch { /* not there, or held */ }`], { stdio: ['ignore', 'ignore', 'pipe'] }));
  await Promise.all(rd.map((p) => once(p.stderr, 'data'))); const t = Date.now(); for (const p of all) p.stdin.end('go\n');
  const got = await Promise.all(outs); took.push(Date.now() - t); await Promise.all(rd.map((p) => { p.kill(); return once(p, 'close'); }));
  const added = got.flatMap((g) => g.ids), kept = new Set(ruleLocal({ do: 'list' }, { soulDir, stateFile }).rules.map((x) => x.id));
  lost += added.filter((i) => !kept.has(i)).length + (new Set(added).size !== added.length ? 1 : 0);
  for (const g of got) { waits.push(...g.ms); for (const b of g.bad) { refused++; const n = `${b[0]} ${b[1]}`; no[n] = (no[n] ?? 0) + 1; if (refused <= 12) console.log(`round ${r}: refused ${JSON.stringify(b)}`); } }
  try { rmSync(home, { recursive: true, force: true }); } catch { /* left */ }
}
waits.sort((a, b) => a - b); took.sort((a, b) => a - b); const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`RESULT ${process.platform}, ${cpus().length} processors, ${burners} busy beside, ${reading} reading the schedule: ${rounds} rounds of 60; refused ${refused} ${JSON.stringify(no)}; said added but not kept ${lost}; one add ms: median ${q(waits, 0.5)}, 99 % ${q(waits, 0.99)}, most ${waits.at(-1)}; a round ms: median ${q(took, 0.5)}, most ${took.at(-1)}`);
for (const p of burn) p.kill();
