// The stop test beside the save and relay tests, over and over. At its end the stop test NAMES each number it would have
// stopped whose process is not one of its own any more, and stops none of those.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'src/daemon/stop.test.mjs', was = readFileSync(file, 'utf8'), a = "  for (const pid of pids) if (alive(pid)) process.kill(pid, 'SIGKILL');\n";
if (was.split(a).length !== 2) throw new Error('the line is not there');
writeFileSync(file, was.replace(a, `  const { spawnSync } = await import('node:child_process');
  const live = pids.filter(alive);
  console.log('NUMBERS ' + JSON.stringify({ started: pids.length, live: live.length }));
  if (live.length) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Where-Object { @(' + live.join(',') + ') -contains $_.ProcessId } | ForEach-Object { "$($_.ProcessId)|$($_.Name)|$($_.CommandLine)" }'], { encoding: 'utf8' });
    for (const row of r.stdout.split(/\\r?\\n/).filter(Boolean)) {
      const own = row.includes(dir);
      console.log('NUMBER ' + (own ? 'own ' : 'STRANGER ') + row.slice(0, 400));
      if (own) process.kill(Number(row.split('|')[0]), 'SIGKILL');
    }
  }
`).replace('after(() => {\n  const { spawnSync }', 'after(async () => {\n  const { spawnSync }'));
const until = Date.now() + 8 * 60_000; let runs = 0, red = 0;
const one = (f) => new Promise((ok) => {
  const p = spawn(process.execPath, ['tools/test.mjs', f], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => ok({ code, out }));
});
const loop = async (f) => {
  while (Date.now() < until) {
    const { code, out } = await one(f), t = new Date().toISOString().slice(11, 19);
    if (f === file) { runs++; for (const l of out.split('\n')) if (/NUMBERS? /.test(l)) console.log(`${t} run ${runs}: ${l.slice(0, 500)}`); }
    if (code !== 0) { red++; console.log(`${t} RED ${f}\n${out.split('\n').filter((l) => /not ok|error|Error|ended|expected|actual/.test(l)).slice(0, 14).join('\n')}`); }
  }
};
await Promise.all([loop(file), loop(file), loop('src/daemon/save.test.mjs'), loop('src/wake/relay.test.mjs')]);
console.log(`NUMBER ALL: ${runs} runs of the stop test, ${red} red of any`);
