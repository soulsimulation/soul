// A test's cleanup of the folder its processes ran in (souls#6726). On Windows a process that has just ended, or a
// scanner reading a file it just closed, holds its folder a moment longer: rmdir fails EBUSY, which rmSync's maxRetries
// does not retry (it retries a folder not yet empty, not one in use). And a process seen running can end before it is
// killed (ESRCH). Neither is a failure of what the test checks.
import { rmSync } from 'node:fs';

const BUSY = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES']);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Whether process `pid` still runs. */
export const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Kills `pid` if it still runs; one that has ended meanwhile is no error, nor is one that is just ending: Windows answers EPERM for it
 *  (one that truly stays is seen by `ended` and `removeDir`, which wait for it). */
export function killIfRunning(pid, signal = 'SIGKILL', { kill = process.kill, platform = process.platform } = {}) {
  try { kill.call(process, pid, signal); } catch (e) { if (e.code !== 'ESRCH' && !(platform === 'win32' && e.code === 'EPERM')) throw e; }
}

/** Waits until none of `pids` runs, at most `within` ms. */
export async function ended(pids, within = 10_000) {
  for (const until = Date.now() + within; pids.some(running) && Date.now() < until;) await sleep(20);
}

/** Removes `dir` and all in it, trying again while a folder in it is still held, at most `within` ms; then throws. */
export async function removeDir(dir, within = 10_000) {
  for (const until = Date.now() + within; ;) {
    try { return rmSync(dir, { recursive: true, force: true }); } catch (e) {
      if (!BUSY.has(e.code) || Date.now() > until) throw e;
      await sleep(100);
    }
  }
}
