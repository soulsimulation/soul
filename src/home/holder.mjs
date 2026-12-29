// soulsimulation/soulsimulation#9910: whether a lock file that names a process is still that process's. After a power cut its
// number may belong to another program, which is alive and holds nothing: such a lock was taken for a running client's.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { windowsTable } from '../away/process.mjs';

/** A Souls command or client, by its file's name: whatever its times say, a lock it is named in is its own. */
const OURS = /\b(?:daemon|souls?|eden|souls-god)\.mjs\b/;
/** How much later than its lock a process must have started to be another one: `ps` gives whole seconds. */
const LATER_MS = 2000, EARLIER_MS = 60_000;

const alive = (pid) => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};
/** What Linux itself says of the process `pid`: `{ ended }` when it ended and nobody has asked for its end yet (it still has its number), else
 *  `{ born }`: when it started, in ticks since the computer did, and which start of the computer that was. No clock and no program is asked.
 *  Null elsewhere, and when it doesn't say. */
function linuxSays(pid, platform = process.platform) {
  if (platform !== 'linux') return null;
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'latin1'), after = stat.slice(stat.lastIndexOf(')') + 2).split(' '); // its name may hold anything
    if (/^[ZXx]$/.test(after[0])) return { ended: true };
    let boot = '';
    try { boot = readFileSync('/proc/sys/kernel/random/boot_id', 'latin1').replace(/[^0-9a-f]/g, ''); } catch { /* the ticks alone */ }
    return /^\d+$/.test(after[19]) ? { born: `l${after[19]}-${boot}` } : null;
  } catch { return null; }
}
let own;
/** When this process started, for a lock it makes: what tells it from a later process of its number (`holding`, `born`). */
export const bornHere = () => (own ??= linuxSays(process.pid)?.born ?? `t${Math.round(performance.timeOrigin)}`);

/** When the process `pid` started (ms) and whether it is a Souls one, or that it `ended`; null when the system doesn't say. Its command line is matched and not kept. */
function processOf(pid, { platform = process.platform, exec = execFileSync, table } = {}) {
  try {
    if (platform === 'win32') {
      const row = (table ? table() : windowsTable(exec)).find((r) => r.pid === pid);
      return row ? { started: row.started, ours: !!row.daemon } : null;
    }
    const line = String(exec('ps', ['-o', 'stat=,lstart=,args=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] }));
    const m = /^\s*(?:(\S+)\s+)?(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)/.exec(line);
    return m ? { ended: /^Z/.test(m[1] ?? ''), started: Date.parse(m[2]), ours: OURS.test(m[3]) } : null;
  } catch { return null; }
}
/**
 * The process `pid` that the lock `file` names: `held` while it runs, `ended`, or `other` when the number belongs to a
 * program that started after the lock was written and is no Souls one. In any doubt it is `held`: a lock is never taken
 * from a client or a move that runs. `oursLaterMs`: for a lock held for a moment, how much later than it a Souls process
 * must have started to be another one too. `born`: what its holder wrote of its own start (`bornHere`); it decides alone,
 * whatever the lock's own time says: the clock may have been set since.
 */
export function holding(file, pid, { oursLaterMs = Infinity, born = '', ...options } = {}) {
  if (!alive(pid)) return 'ended';
  if (pid === process.pid) return 'held';
  const says = linuxSays(pid, options.platform);
  if (says?.ended) return 'ended';
  if (says && /^l/.test(born)) return says.born === born ? 'held' : 'other';
  const p = processOf(pid, options);
  if (p?.ended) return 'ended';
  if (!p || !Number.isFinite(p.started)) return 'held';
  // A process starts before it can say when (a program run by `exec` long before): much earlier is another one only where it is no Souls one.
  if (/^t\d+$/.test(born)) return p.started > Number(born.slice(1)) + LATER_MS || (!p.ours && p.started < Number(born.slice(1)) - EARLIER_MS) ? 'other' : 'held';
  try { return p.started > statSync(file).mtimeMs + (p.ours ? oursLaterMs : LATER_MS) ? 'other' : 'held'; } catch { return 'held'; }
}

/**
 * soulsimulation/soulsimulation#11901: `holding` for the lock of a Soul's client (`held`: what the lock says). After the computer started again
 * its number often belongs to the client of another Soul of the same home, which is a Souls process too: the lock says
 * when its own was started (`born`), and only that one holds it. One that doesn't say is an earlier client's.
 */
export const clientHolds = (file, held, options = {}) => holding(file, held?.pid, { born: held?.born ?? '', ...options });
