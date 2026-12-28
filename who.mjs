// Trial: reads the log of one run. For each request cut off: who listened on that pipe, what became of it, and which
// OTHER test file last touched the same process, pipe, folder or the clock before it.
import { readFileSync } from 'node:fs';
const VICTIM = /^(repeat|first-read)\.test\.mjs$/;
const rows = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => { const [t, pid, test, what, ...r] = l.split(' '); return { t: Number(t), pid: Number(pid), test, what, r, words: r.join(' ') }; });
rows.sort((a, b) => a.t - b.t);
const show = (x, t0) => `${x.t - t0} ms ${x.test} [${x.pid}] ${x.what} ${x.words.slice(0, 260)}`;
const count = {}, bump = (k) => { count[k] = (count[k] ?? 0) + 1; };
const live = new Map(), pipe = new Map(), aimed = new Map(), wrong = [], out = [[], []];
const report = (x, title, pid, at) => {
  const mine = VICTIM.test(x.test), say = (l) => out[mine ? 0 : 1].push(l);
  say(`${mine ? 'HIT' : 'other'} ${title} ${new Date(x.t).toISOString()} ${show(x, x.t)}`);
  if (!mine) return;
  const folder = /souls-[a-z-]+[A-Za-z0-9]{6}/.exec(rows.find((y) => y.pid === pid && y.what === 'START')?.words ?? '')?.[0];
  const touches = (y) => y.pid === pid || Number(y.r[0]) === pid || (['KILL', 'TASKKILL'].includes(y.what) && y.words.includes(String(pid))) || (at && y.r[0] === at) || (folder && y.words.includes(folder)) || y.what === 'CLOCK';
  const near = rows.filter((y) => y.t <= x.t + 1500 && touches(y));
  const other = near.filter((y) => y.test !== x.test && y.t <= x.t + 50).at(-1);
  say(`HIT   LAST TOUCHED BY ANOTHER TEST: ${other ? show(other, x.t) : 'nobody: no other test file touched this process, pipe, folder or the clock'}`);
  for (const y of near.filter((y) => y.t > x.t - 8000).slice(-30)) say(`HIT     ${show(y, x.t)}`);
  const open = new Map(); for (const y of rows) { if (y.t > x.t) break; if (y.test === '-' || y.test === x.test) continue; if (y.what === 'START') open.set(y.pid, y.test); if (y.what === 'EXIT') open.delete(y.pid); }
  say(`HIT   running beside: ${[...new Set(open.values())].join(', ')}`);
  say(`HIT   every kill in the 3 s before: ${rows.filter((y) => /KILL/.test(y.what) && y.t > x.t - 3000 && y.t <= x.t + 50).map((y) => show(y, x.t)).join(' | ') || 'none'}`);
};
for (const x of rows) {
  const to = Number(x.r[0]); bump(x.what);
  if (x.what === 'START') { live.set(x.pid, { x, ended: null }); if (aimed.has(x.pid)) bump('NUMBER GIVEN AGAIN AFTER IT WAS KILLED'); }
  if (x.what === 'EXIT') { const l = live.get(x.pid); if (l) l.ended = x; }
  if (x.what === 'LISTEN') pipe.set(x.r[0], x.pid);
  if (x.what === 'CLOCK') out[1].push(`CLOCK ${show(x, x.t)}`);
  if (['KILL', 'HANDLEKILL', 'TASKKILL'].includes(x.what)) {
    const at = x.what === 'TASKKILL' ? Number(/(\d+)/.exec(x.r.slice(1).join(' '))?.[1]) : to, l = live.get(at);
    aimed.set(at, x);
    if (l && l.x.test !== x.test) wrong.push(`STRANGER KILLED ${new Date(x.t).toISOString()} ${show(x, x.t)} -> a program of ${l.x.test}, started ${x.t - l.x.t} ms before${l.ended ? ', already ended' : ', LIVE'}`);
  }
  if (x.what === 'CUT') report(x, 'request cut off', pipe.get(x.r[0]), x.r[0]);
  if (x.what === 'GONE') { const l = live.get(to); if (l && /daemon\.mjs/.test(l.x.words) && !l.ended && !(aimed.get(to)?.t >= l.x.t)) report({ ...x, test: l.x.test }, 'daemon ended without its own exit, killed by nobody seen', to, null); }
}
for (const l of [...wrong, ...out[0], ...out[1].slice(0, 25)]) console.log(l);
console.log('COUNTS', JSON.stringify(count));
