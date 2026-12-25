// Trial only: adds one test to served/forward.test.mjs and runs the file.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const p = 'served/forward.test.mjs';
writeFileSync(p, readFileSync(p, 'utf8') + readFileSync(new URL('./silent.part.txt', import.meta.url), 'utf8'));
const r = spawnSync(process.execPath, ['tools/test.mjs', p], { encoding: 'utf8', maxBuffer: 1 << 28 });
const out = r.stdout + r.stderr;
for (const l of out.split('\n')) if (/SILENT|^ok|^not ok|TRIAL/.test(l)) console.log(l.slice(0, 400));
if (!/SILENT one command/.test(out)) console.log(out.slice(-6000));
