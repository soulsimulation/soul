// Trial only: says after each step who holds each Soul's lock, and on a failure the Soul's log.
import { readFileSync, writeFileSync } from 'node:fs';
const f = 'served/forward.test.mjs';
let s = readFileSync(f, 'utf8');
const mark = "async function doctorSays(h, label) {\n";
if (!s.includes(mark)) throw new Error('doctorSays not found');
s = s.replace(mark, `async function lockSaid(h, label) {
  for (const id of soulsWithTokens(h.home)) {
    const rt = runtimeOf(h.home, id), text = (() => { try { return readFileSync(rt.lock, 'utf8').trim(); } catch (e) { return e.code; } })();
    const pid = (await statusOf(h, id).catch(() => null))?.pid ?? null, held = (() => { try { return JSON.parse(text).pid; } catch { return null; } })();
    const log = (() => { try { return readFileSync(rt.log, 'utf8'); } catch (e) { return String(e.code); } })();
    const ok = held !== null && held === pid;
    console.log(\`LOCKS \${ok ? 'same' : 'DIFFER'} | \${label} | \${id.slice(0, 8)} | lock \${text.slice(0, 60)} | answers \${pid} | starts \${(log.match(/listening for/g) ?? []).length} refused \${(log.match(/not started/g) ?? []).length}\`);
    if (!ok) console.log(\`LOG \${id.slice(0, 8)}\\n\${log.split('\\n').slice(-60).map((l) => 'LOG   ' + l.slice(0, 300)).join('\\n')}\`);
  }
}
async function doctorSays(h, label) {
  await lockSaid(h, label);
`);
s = s.replace(/^test\('(?!D1, D2, D3)/gm, "test.skip('");
writeFileSync(f, s);
