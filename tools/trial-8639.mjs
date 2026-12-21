// Trial (not for merge): copies of served/home.test.mjs at once, some rounds; prints each failure and the server's log near it.
import { spawn } from 'node:child_process';
const [copies, rounds] = process.argv.slice(2).map(Number);
let bad = 0, ran = 0;
for (let r = 0; r < rounds; r++) {
  await Promise.all(Array.from({ length: copies }, (_, k) => new Promise((ok) => {
    let out = '';
    const p = spawn(process.execPath, ['--test', '--test-reporter=tap', 'served/home.test.mjs'], { env: { ...process.env, BRAIN_MODE: 'fake' } });
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', () => {
      ran++;
      const lines = out.split('\n');
      if (lines.some((l) => /^not ok/.test(l))) {
        bad++;
        console.log(`== round ${r} copy ${k}: ${lines.filter((l) => /^not ok/.test(l)).join(' | ')}`);
        for (const l of lines.filter((x) => /TRIAL/.test(x))) {
          console.log(l.trim());
          const t = Number(/"at":(\d+)/.exec(l)?.[1]);
          for (const s of lines) { const m = /SRV (\d+)/.exec(s); if (m && t - Number(m[1]) < 20000 && Number(m[1]) <= t + 500) console.log(`   ${Number(m[1]) - t} ${s.slice(s.indexOf('SRV') + 18)}`); }
        }
        if (!/TRIAL/.test(out)) console.log(out.split('\n').filter((l) => /error|failed|fetch/.test(l)).slice(0, 20).join('\n'));
      }
      ok();
    });
  })));
  console.log(`round ${r}: ${bad} of ${ran} failed`);
}
