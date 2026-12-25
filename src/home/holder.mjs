// soulsimulation/soulsimulation#9910: whether a lock file that names a process is still that process's. After a power cut its
// number may belong to another program, which is alive and holds nothing: such a lock was taken for a running client's.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { windowsTable } from '../away/process.mjs';

/** A Souls command or client, by its file's name: whatever its times say, a lock it is named in is its own. */
const OURS = /\b(?:daemon|souls?|eden|souls-god)\.mjs\b/;
/** How much later than its lock a process must have started to be another one: `ps` gives whole seconds. */
const LATER_MS = 2000;

const alive = (pid) => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};
/** When the process `pid` started (ms) and whether it is a Souls one; null when the system doesn't say. Its command line is matched and not kept. */
function processOf(pid, { platform = process.platform, exec = execFileSync, table } = {}) {
  try {
    if (platform === 'win32') {
      const row = (table ? table() : windowsTable(exec)).find((r) => r.pid === pid);
      return row ? { started: row.started, ours: !!row.daemon } : null;
    }
    const line = String(exec('ps', ['-o', 'lstart=,args=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] }));
    const m = /^\s*(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)/.exec(line);
    return m ? { started: Date.parse(m[1]), ours: OURS.test(m[2]) } : null;
  } catch { return null; }
}
/**
 * The process `pid` that the lock `file` names: `held` while it runs, `ended`, or `other` when the number belongs to a
 * program that started after the lock was written and is no Souls one. In any doubt it is `held`: a lock is never taken
 * from a client or a move that runs. `oursLaterMs`: for a lock held for a moment, how much later than it a Souls process
 * must have started to be another one too.
 */
export function holding(file, pid, { oursLaterMs = Infinity, ...options } = {}) {
  if (!alive(pid)) return 'ended';
  if (pid === process.pid) return 'held';
  const p = processOf(pid, options);
  if (!p || !Number.isFinite(p.started)) return 'held';
  try { return p.started > statSync(file).mtimeMs + (p.ours ? oursLaterMs : LATER_MS) ? 'other' : 'held'; } catch { return 'held'; }
}
