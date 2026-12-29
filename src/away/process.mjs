// Owned process groups survive a crashed dispatcher. Keep the record and exclusion until the whole group is gone.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { TURN_MINUTES } from './settings.mjs';
import { readState } from './state.mjs';
const recordFile = (home) => join(home, 'away', 'child.json');
export function childRecord(home) { try { return JSON.parse(readFileSync(recordFile(home), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
const valid = (pid) => Number.isInteger(pid) && pid > 1;
function exists(pid, kill) { try { kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } }
// soulsimulation/soulsimulation#6704: the record's `started` is the clock read the moment the leader's spawn returned, so the
// leader itself started at or before it. A process at that pid that started later is a newer one given the same pid.
// Windows' creation time is exact to a clock tick; POSIX `ps` gives whole seconds, and Linux derives them from its boot time.
const slackMs = (platform) => (platform === 'win32' ? 100 : 1000);
const ours = (started, record, platform) => Number.isFinite(started) && started <= (Number.isFinite(record.started) ? record.started : record.written) + slackMs(platform);
/** The record as `ours` reads it. One from before start times were kept (souls#6704) was written the moment its turn began,
 * so `written`, its file's time, is the latest its leader can have started: a later process at that pid is not the turn.
 * One that cannot be read (cut off by a power cut or a full disk) is `{cut: true, written}`. */
function recordOf(home) {
  let child, cut = false; try { child = childRecord(home); } catch { cut = true; }
  if (!cut && (!child || Number.isFinite(child.started))) return child;
  let written = Infinity; try { written = statSync(recordFile(home)).mtimeMs; } catch { /* not known: nothing is told apart by it */ }
  return cut ? { cut, written } : { ...child, written };
}
/** Until when an unreadable record holds the owner's one turn, or null: as long as its turn may run (`away limit`) and a
 * minute, for no process can be asked about. It never holds without end, so not from a time the clock has yet to reach. */
function cutHolds(home, { written }, now = Date.now()) {
  const until = written + ((readState(home).turnLimitMin ?? TURN_MINUTES) + 1) * 60_000;
  return written <= now + 60_000 && now < until ? until : null;
}
/**
 * soul#316: Windows' process table, one PowerShell read: `[{pid, parent, started, rssBytes, daemon}]`. `started` is the
 * process's creation time in ms (NaN when Windows gives none); `daemon` is a Souls daemon's command line (`node.exe`,
 * `daemon.mjs --home … --soul …`) and empty for every other process: no other command line, account or environment
 * variable is read out. WQL through .NET's `[wmisearcher]` and no cmdlet, so PowerShell looks up no module to run it:
 * on the Windows runner `Get-CimInstance` took 21 to 27 s a read with PATH and the home alone (as a test runs the client)
 * and 0.3 to 4.6 s with a session's variables; this read takes 0.3 s with either. It is written as UTF-8, so a home
 * under a name with accents reads back as it is.
 */
const TABLE = [
  'try { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) } catch {}',
  '$t = [char]9; $o = [Text.StringBuilder]::new()',
  "foreach ($p in ([wmisearcher]'SELECT ProcessId,ParentProcessId,CreationDate,WorkingSetSize,Name,CommandLine FROM Win32_Process').Get()) {",
  "$s = ''; if ($p.CreationDate) { $s = ([DateTimeOffset][Management.ManagementDateTimeConverter]::ToDateTime($p.CreationDate)).ToUnixTimeMilliseconds() }",
  "$c = ''; if ($p.Name -eq 'node.exe' -and $p.CommandLine -match 'daemon.mjs.+--home.+--soul') { $c = $p.CommandLine }",
  '[void]$o.Append([string]$p.ProcessId + $t + $p.ParentProcessId + $t + $s + $t + $p.WorkingSetSize + $t + $c + [char]10) }',
  '[Console]::Out.Write($o.ToString())',
].join('; ').replaceAll('{; ', '{ ').replaceAll('; }', ' }');
export function windowsTable(exec = execFileSync) {
  const text = String(exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', TABLE], { encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20 }) ?? '');
  return text.split(/\r?\n/).flatMap((line) => {
    const [pid, parent, started, rss, ...daemon] = line.split('\t');
    return /^\d+$/.test(pid ?? '') ? [{ pid: Number(pid), parent: Number(parent), started: started ? Number(started) : NaN, rssBytes: Number(rss) || null, daemon: daemon.join('\t') }] : [];
  });
}
/** soul#316: the table read once for everything one command asks (the daemons, an away turn's tree): its rows, or its
 * error, again on each later call. A wait that watches processes end reads afresh instead (`stopOwnedChild`). */
export function sharedTable(exec = execFileSync) {
  let got;
  return () => {
    got ??= (() => { try { return { rows: windowsTable(exec) }; } catch (e) { return { error: e }; } })();
    if (got.error) throw got.error;
    return got.rows;
  };
}
function windowsTree(record, exec, table) {
  // Only process relationships and start times are used here, never command lines, accounts or environment variables.
  const rows = table ? table() : windowsTable(exec);
  const leader = rows.find((r) => r.pid === record.pid), legacy = !Number.isFinite(record.started);
  // A live process at the pid that is not the leader means the leader is gone and its pid is someone else's: nothing is ours.
  if (leader && !(legacy && !Number.isFinite(leader.started)) && !ours(leader.started, record, 'win32')) return [];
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
function owned(child, platform, kill, exec) {
  if (!valid(child?.pid)) return false;
  if (platform === 'win32') return true;
  const started = posixStart(child, kill, exec);
  return !Number.isFinite(started) || ours(started, child, 'posix');
}
const treeAlive = (child, platform, kill, exec, table) => (platform !== 'win32' ? exists(-child.pid, kill) : windowsTree(child, exec, table).some((pid) => exists(pid, kill)));
/** `table`: a command's shared read (`sharedTable`), else Windows' table is read here. */
export function childAlive(home, { platform = process.platform, kill = process.kill, exec = execFileSync, table } = {}) {
  const child = recordOf(home);
  if (child?.cut) return cutHolds(home, child) !== null;
  return owned(child, platform, kill, exec) && treeAlive(child, platform, kill, exec, table);
}
/**
 * A turn recorded before start times were kept (souls#6704) is known by its number alone, which the system may have given
 * to another program since. While something runs under that number that did not start after the record was written:
 * `{pid, code, say}`, what it is and what the owner can do. Else null. Nothing is ended by such a number.
 * So too a record that cannot be read, while it holds the one turn: `{until, code, say}`.
 */
export function unproven(home, { platform = process.platform, kill = process.kill, exec = execFileSync, table } = {}) {
  const child = recordOf(home);
  if (child?.cut) {
    const until = cutHolds(home, child);
    return until === null ? null : { until: new Date(until).toISOString(), code: 'away-record-unreadable',
      say: 'The record of an away turn, the file away/child.json in this home, cannot be read (cut off, as by a power cut or a full disk), so whether that turn still runs cannot be told, and nothing was ended. If no agent turn is running, your owner can remove that file.' };
  }
  if (!child || Number.isFinite(child.started) || !owned(child, platform, kill, exec) || !treeAlive(child, platform, kill, exec, table)) return null;
  const since = platform === 'win32' ? (table ? table() : windowsTable(exec)).find((r) => r.pid === child.pid)?.started : posixStart(child, kill, exec);
  return { pid: child.pid, code: 'away-turn-unproven', say: `An away turn from an older client was recorded only by its process number, ${child.pid}. ${Number.isFinite(since) ? `The process with that number started at ${new Date(since).toISOString()}` : 'Something still runs under that number'}, and it may be another program, so it was left running. Your owner can look at it: if it is an old agent turn, end it; if it is not, remove the file away/child.json in this home.` };
}
export async function stopOwnedChild(home, options = {}) {
  const { platform = process.platform, kill = process.kill, exec = execFileSync, waitMs = 2000 } = options;
  const child = recordOf(home); if (!child) return true;
  if (unproven(home, { platform, kill, exec })) return false;
  // The leader's identity is read once: a reused pid is treated as already gone, and nothing is killed.
  const mine = owned(child, platform, kill, exec);
  // soul#316: on Windows the tree is read (a PowerShell each time) at the start and once after each wait, so a process
  // it started meanwhile is seen; between those, its processes are watched by pid.
  let tree = null;
  const pids = () => (tree ??= windowsTree(child, exec));
  const isAlive = () => mine && (platform !== 'win32' ? exists(-child.pid, kill) : pids().some((pid) => exists(pid, kill)));
  const afresh = () => { tree = null; return isAlive(); };
  const signal = (force) => {
    if (platform !== 'win32') { try { kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } }
    else {
      // Query descendants even if the leader is gone, then stop every surviving branch with taskkill's tree flag.
      for (const pid of [...pids()].reverse()) if (exists(pid, kill)) {
        try { exec('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); }
        catch { if (exists(pid, kill)) throw Object.assign(new Error('The away process tree could not be stopped.'), { code: 'away-child-still-running' }); }
      }
    }
  };
  if (isAlive()) {
    signal(false);
    const until = Date.now() + waitMs;
    while (isAlive() && Date.now() < until) await new Promise((r) => setTimeout(r, 10));
    if (afresh()) signal(true);
    const killedUntil = Date.now() + 2000;
    while (isAlive() && Date.now() < killedUntil) await new Promise((r) => setTimeout(r, 10));
    if (afresh()) return false;
  }
  // Never delete a later runner's record.
  const now = recordOf(home);
  if (now?.turnId === child.turnId && now?.written === child.written) try { unlinkSync(recordFile(home)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return true;
}
