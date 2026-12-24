// A trial, not for main (soulsimulation/soulsimulation#9535): how long each Soul of a long run stood after a refused step, read from its client's log.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2], meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
const rows = readFileSync(join(dir, 'run.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const end = Math.min(meta.t0 + meta.hours * 3_600_000, rows.at(-1)?.at ?? Infinity), all = { refused: 0, stopped: 0, passed: 0, s: 0, stands: [] };
for (const p of meta.people) {
  const lines = readFileSync(join(dir, 'home/.souls/souls', p.id, 'runtime/daemon.log'), 'utf8').split('\n').filter((l) => /^20\d\d-/.test(l) && / plan \w+: /.test(l)).map((l) => ({ at: Date.parse(l.slice(0, 24)), l }));
  const turns = rows.filter((r) => r.what === 'turn' && r.id === p.id), out = [];
  let passed = 0;
  for (const [k, { at, l }] of lines.entries()) {
    if (/skipped, it goes on/.test(l)) { passed++; console.log(`PASSED ${p.name} ${new Date(at).toISOString()} ${l.slice(25, 160)}`); continue; }
    if (!/: refused at step/.test(l) || at > end) continue;
    const goes = lines.slice(k + 1).find((x) => /: step \d+ (sent|rises)/.test(x.l))?.at ?? end, turn = turns.find((t) => t.at >= at - 1000);
    out.push({ s: Math.round((Math.min(goes, end) - at) / 1000), turnS: turn ? Math.round((turn.at - at) / 1000) : null, reason: turn?.skipped?.reason ?? null, own: / schedule: /.test(l) });
  }
  const s = out.reduce((a, x) => a + x.s, 0);
  console.log(`STANDING ${p.name}: refused ${out.length + passed}, passed over ${passed}, stopped the plan ${out.length}, stood ${s} s ${JSON.stringify(out)}`);
  all.refused += out.length + passed; all.passed += passed; all.stopped += out.length; all.s += s; all.stands.push(...out.map((x) => x.s));
}
const charged = rows.filter((r) => r.what === 'turn').length;
console.log(`RESULT ${JSON.stringify({ arm: process.env.LONG_REFUSED || 'none', refused: all.refused, passed: all.passed, stopped: all.stopped, stoodS: all.s, longestS: Math.max(0, ...all.stands), soulTurns: charged })}`);
