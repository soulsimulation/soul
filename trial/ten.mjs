// trial only: the one test ten times on a machine as it is, then ten times with each save 25 ms slower. node ten.mjs
import { spawnSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs';
const file = 'src/creator/session.mjs', was = readFileSync(file, 'utf8'), slow = was.replace('moveHeld(tmp, file); });', 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); moveHeld(tmp, file); });');
if (slow === was) throw new Error('not patched');
for (const [how, text] of [['as it is', was], ['25 ms slower', slow]]) {
  writeFileSync(file, text); const said = []; let ok = 0;
  for (let i = 0; i < 10; i++) { const r = spawnSync(process.execPath, ['tools/test.mjs', 'src/creator/session.test.mjs'], { encoding: 'utf8' }), t = r.stdout + r.stderr; if (r.status === 0) ok++; const left = t.match(/refused after the whole wait: (\d+)/)?.[1]; said.push(r.status === 0 ? `ok${left ? ` (${left} refused)` : ''}` : `${[...t.matchAll(/not ok \d+ - ([^\r\n]*)/g)].map((m) => m[1].slice(0, 45)).join('; ')}: ${t.match(/(\d+) !== (\d+)/)?.[0] ?? t.match(/error: .*/)?.[0]}`); }
  console.log(`TEN ${process.env.WHICH}, ${how}: ${ok} of 10 pass | ${said.join(' | ')}`);
}
