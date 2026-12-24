// Keeps this machine busy: `node load.mjs <n>` runs n processes that only count, until it is ended.
import { spawn } from 'node:child_process';
const all = Array.from({ length: Number(process.argv[2]) }, () => spawn(process.execPath, ['-e', 'for (const end = Date.now() + 900000; Date.now() < end;);'], { stdio: 'ignore' }));
process.on('exit', () => { for (const p of all) p.kill(); });
setTimeout(() => process.exit(0), 900_000);
