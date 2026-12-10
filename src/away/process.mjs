// Owned process groups survive a crashed dispatcher. Keep the record and exclusion until the whole group is gone.
import { execFileSync } from 'node:child_process';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const recordFile = (home) => join(home, 'away', 'child.json');
export function childRecord(home) { try { return JSON.parse(readFileSync(recordFile(home), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
const valid = (pid) => Number.isInteger(pid) && pid > 1;
function exists(pid, kill) { try { kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } }
// soulsimulation/souls#6704: the record's `started` is the clock read the moment the leader's spawn returned, so the
// leader itself started at or before it. A process at that pid that started later is a newer one given the same pid.
// Windows' creation time is exact to a clock tick; POSIX `ps` gives whole seconds, and Linux derives them from its boot time.
const slackMs = (platform) => (platform === 'win32' ? 100 : 1000);
const ours = (started, record, platform) => Number.isFinite(started) && started <= record.started + slackMs(platform);
/** souls#6704: a record from before start times were kept is stopped by its pid, as then, and given its leader's own start
 * time where it can be read, so that its next stop is checked. */
function adopt(home, record, started) {
  if (Number.isFinite(record.started) || !Number.isFinite(started)) return;
  record.started = started;
  try { const now = childRecord(home); if (now?.pid === record.pid && now.turnId === record.turnId && !Number.isFinite(now.started)) writeFileSync(recordFile(home), JSON.stringify({ ...now, started }), { mode: 0o600 }); } catch { /* checked from the next read */ }
}
function windowsTree(home, record, exec) {
  // Only process relationships and start times are read, never command lines, accounts or environment variables.
  const query = 'Import-Module CimCmdlets, Microsoft.PowerShell.Utility; Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,@{n=\'Started\';e={if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }}} | ConvertTo-Json -Compress';
  const raw = JSON.parse(String(exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query], { encoding: 'utf8', windowsHide: true }) || '[]'));
  const rows = (Array.isArray(raw) ? raw : [raw]).map((r) => ({ pid: Number(r?.ProcessId), parent: Number(r?.ParentProcessId), started: r?.Started == null ? NaN : Number(r.Started) }));
  const leader = rows.find((r) => r.pid === record.pid), legacy = !Number.isFinite(record.started);
  if (legacy) adopt(home, record, leader?.started);
  // A live process at the pid that is not the leader means the leader is gone and its pid is someone else's: nothing is ours.
  else if (leader && !ours(leader.started, record, 'win32')) return [];
  // Windows keeps a dead parent's pid on its children, so a process older than its supposed parent is not its child.
  const since = new Map([[record.pid, leader ? leader.started : legacy ? -Infinity : record.started - slackMs('win32')]]); let changed = true;
  while (changed) { changed = false; for (const r of rows) if (since.has(r.parent) && !since.has(r.pid) && !(r.started < since.get(r.parent))) { since.set(r.pid, r.started); changed = true; } }
  return [...since.keys()].filter(valid);
}
/** POSIX: the leader's start time, or NaN: one `ps` read, and only while a process holds the pid. While any of the group
 * lives the kernel never gives its id to another process, so a gone leader needs no check. */
function posixStart(record, kill, exec) {
  if (!exists(record.pid, kill)) return NaN;
  try { return Date.parse(String(exec('ps', ['-o', 'lstart=', '-p', String(record.pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] })).trim()); } catch { return NaN; }
}
/** Whether the record still names a process group or tree of ours: not once its pid is held by a newer process. */
function owned(home, child, platform, kill, exec) {
  if (!valid(child?.pid)) return false;
  if (platform === 'win32') return true;
  const started = posixStart(child, kill, exec);
  if (!Number.isFinite(child.started)) { adopt(home, child, started); return true; }
  return !Number.isFinite(started) || ours(started, child, 'posix');
}
const treeAlive = (home, child, platform, kill, exec) => (platform !== 'win32' ? exists(-child.pid, kill) : windowsTree(home, child, exec).some((pid) => exists(pid, kill)));
export function childAlive(home, { platform = process.platform, kill = process.kill, exec = execFileSync } = {}) {
  const child = childRecord(home);
  return owned(home, child, platform, kill, exec) && treeAlive(home, child, platform, kill, exec);
}
export async function stopOwnedChild(home, options = {}) {
  const { platform = process.platform, kill = process.kill, exec = execFileSync, waitMs = 2000 } = options;
  const child = childRecord(home); if (!child) return true;
  // The leader's identity is read once: a reused pid is treated as already gone, and nothing is killed.
  const mine = owned(home, child, platform, kill, exec), isAlive = () => mine && treeAlive(home, child, platform, kill, exec);
  const signal = (force) => {
    if (platform !== 'win32') { try { kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } }
    else {
      // Query descendants even if the leader is gone, then stop every surviving branch with taskkill's tree flag.
      for (const pid of windowsTree(home, child, exec).reverse()) if (exists(pid, kill)) {
        try { exec('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); }
        catch { if (exists(pid, kill)) throw Object.assign(new Error('The away process tree could not be stopped.'), { code: 'away-child-still-running' }); }
      }
    }
  };
  if (isAlive()) {
    signal(false);
    const until = Date.now() + waitMs;
    while (isAlive() && Date.now() < until) await new Promise((r) => setTimeout(r, 10));
    if (isAlive()) signal(true);
    const killedUntil = Date.now() + 2000;
    while (isAlive() && Date.now() < killedUntil) await new Promise((r) => setTimeout(r, 10));
    if (isAlive()) return false;
  }
  // Never delete a later runner's record.
  if (childRecord(home)?.turnId === child.turnId) try { unlinkSync(recordFile(home)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return true;
}
