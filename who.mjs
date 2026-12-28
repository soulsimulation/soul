// Reads the trial's log: which ends were nobody's wish, and which kills were aimed at a number that had ended.
import { readFileSync } from 'node:fs';
const rows = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => { const [t, pid, what, ...r] = l.split(' '); return { t: Number(t), pid: Number(pid), what, r, l }; }).sort((a, b) => a.t - b.t);
const live = new Map(), names = new Map(), count = {}; const bump = (k) => { count[k] = (count[k] ?? 0) + 1; };
const near = (t, pids) => rows.filter((x) => Math.abs(x.t - t) < 1500 && (pids.includes(x.pid) || pids.includes(Number(x.r[0])))).slice(0, 14).forEach((x) => console.log('      ', x.t - t, x.l.slice(14, 330)));
const wished = new Set();
for (const x of rows) {
  const to = Number(x.r[0]);
  if (x.what === 'START') { if (live.has(x.pid)) bump('number used again, no end seen'); live.set(x.pid, { from: x.t, name: x.r.slice(1).join(' ') }); names.set(x.pid, x.r.slice(1).join(' ')); }
  if (x.what === 'EXIT') { const l = live.get(x.pid); if (l) l.exit = { t: x.t, code: x.r[0] }; }
  if (x.what === 'THROWN') { bump('thrown'); if (/daemon\.mjs/.test(names.get(x.pid) ?? '')) console.log('WHO THROWN in a daemon', x.l.slice(14, 500)); }
  if (['KILL', 'HANDLEKILL', 'TASKKILL'].includes(x.what)) {
    bump(x.what); const at = x.what === 'TASKKILL' ? Number(/(\d+)/.exec(x.r.slice(1).join(' '))?.[1]) : to; wished.add(`${at}`);
    const l = live.get(at);
    if (x.what !== 'HANDLEKILL') console.log('WHO', x.what, x.t, 'by', x.pid, (names.get(x.pid) ?? '').slice(0, 70), '->', at, l ? `${l.exit ? 'ENDED BEFORE' : 'live'} ${l.name.slice(0, 110)}` : 'unknown', x.r.slice(1).join(' ').slice(0, 160));
  }
  if (x.what === 'GONE') {
    const l = live.get(to), wish = wished.delete(`${to}`);
    if (l && /daemon\.mjs/.test(l.name)) { bump(`daemon ended ${x.r[1]} ${x.r[2]}${l.exit ? '' : ' WITHOUT ITS OWN EXIT'}${wish ? ' (killed)' : ''}`);
      if (!l.exit && !wish) { console.log('WHO DIED', x.l.slice(0, 260)); near(x.t, [to]); } }
    live.delete(to);
  }
  if (x.what === 'CUT') { bump(`cut ${x.r[0]}`); if (x.r[0] !== 'say') console.log('WHO CUT', x.t, 'in', (names.get(x.pid) ?? '').slice(0, 60), x.r.join(' ')); }
}
console.log('WHO COUNTS', JSON.stringify(count));
